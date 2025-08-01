import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MileageRateManagementService, RateCalculationRequest, RateUpdateRequest, BulkRateUpdateRequest } from '../services/MileageRateManagementService';

// Extend Request interface to include user property
declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      organizationId: string;
      userId: string;
      email?: string;
      roles?: string[];
    };
    sessionID?: string;
  }
}

export class MileageRateManagementController {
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
      const validRateTypes = ['IRS_STANDARD', 'COMPANY_CUSTOM', 'VEHICLE_SPECIFIC', 'EMPLOYEE_SPECIFIC', 'REGION_SPECIFIC', 'PROJECT_SPECIFIC'];
      if (!validRateTypes.includes(rateData.rateType)) {
        res.status(400).json({
          success: false,
          error: `Invalid rate type. Must be one of: ${validRateTypes.join(', ')}`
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
      rateData.unit = rateData.unit || 'MILES';
      rateData.isActive = rateData.isActive ?? true;
      rateData.applicabilityRules = rateData.applicabilityRules || {};
      rateData.rateStructure = rateData.rateStructure || { baseRate: rateData.rate };
      rateData.complianceInfo = rateData.complianceInfo || {};
      rateData.metadata = rateData.metadata || {};

      // Check admin permissions for certain rate types
      if (['IRS_STANDARD', 'COMPANY_CUSTOM'].includes(rateData.rateType) && !this.isAdmin(userId)) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to create this rate type'
        });
        return;
      }

      const rate = await this.rateService.createMileageRate(rateData, userId);

      res.status(201).json({
        success: true,
        data: rate
      });

    } catch (error) {
      console.error('Error creating mileage rate:', error);
      
      if (error.message.includes('conflicts with') || error.message.includes('required') || error.message.includes('must be')) {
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
  }

  async updateMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId, userId } = req.user as any;
      
      const updateRequest: RateUpdateRequest = {
        rateId,
        updates: req.body.updates || {},
        reason: req.body.reason,
        effectiveDate: req.body.effectiveDate ? new Date(req.body.effectiveDate) : undefined,
        impactAssessment: req.body.impactAssessment
      };

      // Validate required fields
      if (!updateRequest.reason) {
        res.status(400).json({
          success: false,
          error: 'Update reason is required'
        });
        return;
      }

      // Convert date strings in updates
      if (updateRequest.updates.effectiveDate && typeof updateRequest.updates.effectiveDate === 'string') {
        updateRequest.updates.effectiveDate = new Date(updateRequest.updates.effectiveDate);
      }
      if (updateRequest.updates.expiryDate && typeof updateRequest.updates.expiryDate === 'string') {
        updateRequest.updates.expiryDate = new Date(updateRequest.updates.expiryDate);
      }

      // Validate rate if being updated
      if (updateRequest.updates.rate !== undefined) {
        if (updateRequest.updates.rate <= 0) {
          res.status(400).json({
            success: false,
            error: 'Rate must be positive'
          });
          return;
        }

        if (updateRequest.updates.rate > 5.00) {
          res.status(400).json({
            success: false,
            error: 'Rate seems unusually high (>$5.00). Please verify.'
          });
          return;
        }
      }

      const updatedRate = await this.rateService.updateMileageRate(updateRequest, userId, organizationId);

      res.json({
        success: true,
        data: updatedRate
      });

    } catch (error) {
      console.error('Error updating mileage rate:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Mileage rate not found'
        });
      } else if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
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

  async calculateMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      
      const calculationRequest: RateCalculationRequest = {
        organizationId,
        employeeId: req.body.employeeId || userId,
        vehicleId: req.body.vehicleId,
        distance: req.body.distance,
        unit: req.body.unit || 'MILES',
        tripDate: req.body.tripDate ? new Date(req.body.tripDate) : new Date(),
        purpose: req.body.purpose,
        projectId: req.body.projectId,
        departmentId: req.body.departmentId,
        region: req.body.region,
        isWeekend: req.body.isWeekend || false,
        isHoliday: req.body.isHoliday || false,
        isOvertime: req.body.isOvertime || false,
        customCriteria: req.body.customCriteria || {}
      };

      // Validate required fields
      if (!calculationRequest.distance || calculationRequest.distance <= 0) {
        res.status(400).json({
          success: false,
          error: 'Distance must be positive'
        });
        return;
      }

      if (calculationRequest.distance > 1000) {
        res.status(400).json({
          success: false,
          error: 'Distance seems unusually high (>1000 miles). Please verify.'
        });
        return;
      }

      if (!calculationRequest.purpose) {
        res.status(400).json({
          success: false,
          error: 'Trip purpose is required'
        });
        return;
      }

      // Validate unit
      if (!['MILES', 'KILOMETERS'].includes(calculationRequest.unit)) {
        res.status(400).json({
          success: false,
          error: 'Unit must be MILES or KILOMETERS'
        });
        return;
      }

      const result = await this.rateService.calculateMileageRate(calculationRequest);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error calculating mileage rate:', error);
      
      if (error.message.includes('No applicable')) {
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
          error: 'Failed to calculate mileage rate'
        });
      }
    }
  }

  async bulkUpdateRates(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      
      const bulkRequest: BulkRateUpdateRequest = {
        organizationId,
        updateType: req.body.updateType,
        effectiveDate: new Date(req.body.effectiveDate),
        updates: req.body.updates || [],
        globalMultiplier: req.body.globalMultiplier,
        notificationSettings: req.body.notificationSettings || {
          notifyEmployees: false,
          notifyManagers: false,
          notifyFinance: false
        }
      };

      // Validate required fields
      if (!bulkRequest.updateType) {
        res.status(400).json({
          success: false,
          error: 'Update type is required'
        });
        return;
      }

      const validUpdateTypes = ['IRS_ANNUAL_UPDATE', 'COMPANY_POLICY_CHANGE', 'INFLATION_ADJUSTMENT', 'CUSTOM'];
      if (!validUpdateTypes.includes(bulkRequest.updateType)) {
        res.status(400).json({
          success: false,
          error: `Invalid update type. Must be one of: ${validUpdateTypes.join(', ')}`
        });
        return;
      }

      if (!bulkRequest.effectiveDate) {
        res.status(400).json({
          success: false,
          error: 'Effective date is required'
        });
        return;
      }

      if (!bulkRequest.updates || bulkRequest.updates.length === 0) {
        res.status(400).json({
          success: false,
          error: 'At least one rate update is required'
        });
        return;
      }

      // Validate each update
      for (const update of bulkRequest.updates) {
        if (!update.reason) {
          res.status(400).json({
            success: false,
            error: 'Reason is required for each rate update'
          });
          return;
        }

        if (!update.newRate || update.newRate <= 0) {
          res.status(400).json({
            success: false,
            error: 'New rate must be positive for each update'
          });
          return;
        }

        if (update.newRate > 5.00) {
          res.status(400).json({
            success: false,
            error: 'New rate seems unusually high (>$5.00). Please verify.'
          });
          return;
        }
      }

      // Check admin permissions for bulk updates
      if (!this.isAdmin(userId)) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions for bulk rate updates'
        });
        return;
      }

      const result = await this.rateService.bulkUpdateRates(bulkRequest, userId);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error performing bulk rate update:', error);
      
      if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to perform bulk rate update'
        });
      }
    }
  }

  async getRateComparisonAnalysis(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      
      const analysis = await this.rateService.getRateComparisonAnalysis(organizationId);

      res.json({
        success: true,
        data: analysis
      });

    } catch (error) {
      console.error('Error getting rate comparison analysis:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get rate comparison analysis'
      });
    }
  }

  async getRateAuditReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { startDate, endDate } = req.query;

      // Validate date parameters
      if (!startDate || !endDate) {
        res.status(400).json({
          success: false,
          error: 'Start date and end date are required'
        });
        return;
      }

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format'
        });
        return;
      }

      if (start >= end) {
        res.status(400).json({
          success: false,
          error: 'Start date must be before end date'
        });
        return;
      }

      const report = await this.rateService.getRateAuditReport(organizationId, start, end);

      res.json({
        success: true,
        data: report
      });

    } catch (error) {
      console.error('Error getting rate audit report:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get rate audit report'
      });
    }
  }

  async getMileageRates(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const {
        rateType,
        isActive,
        effectiveDate,
        includeExpired
      } = req.query;

      const filters: any = {};

      if (rateType) {
        filters.rateType = rateType as string;
      }

      if (isActive !== undefined) {
        filters.isActive = isActive === 'true';
      }

      if (effectiveDate) {
        filters.effectiveDate = new Date(effectiveDate as string);
        if (isNaN(filters.effectiveDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid effective date format'
          });
          return;
        }
      }

      if (includeExpired !== undefined) {
        filters.includeExpired = includeExpired === 'true';
      }

      const rates = await this.rateService.getMileageRates(organizationId, filters);

      res.json({
        success: true,
        data: rates
      });

    } catch (error) {
      console.error('Error getting mileage rates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mileage rates'
      });
    }
  }

  async getMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId } = req.user as any;

      const rates = await this.rateService.getMileageRates(organizationId);
      const rate = rates.find(r => r.id === rateId);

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
      console.error('Error getting mileage rate:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mileage rate'
      });
    }
  }

  async deleteMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId, userId } = req.user as any;

      // Check admin permissions
      if (!this.isAdmin(userId)) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to delete mileage rates'
        });
        return;
      }

      // Instead of actually deleting, we'll deactivate the rate
      const updateRequest: RateUpdateRequest = {
        rateId,
        updates: {
          isActive: false,
          metadata: {
            changeReason: 'Rate deactivated',
            lastUpdated: new Date()
          }
        },
        reason: 'Rate deactivated by admin'
      };

      const updatedRate = await this.rateService.updateMileageRate(updateRequest, userId, organizationId);

      res.json({
        success: true,
        message: 'Mileage rate deactivated successfully',
        data: updatedRate
      });

    } catch (error) {
      console.error('Error deleting mileage rate:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Mileage rate not found'
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to delete mileage rate'
        });
      }
    }
  }

  private isAdmin(userId: string): boolean {
    // Mock implementation - in production, would check actual user roles
    return true; // Simplified for testing
  }
}