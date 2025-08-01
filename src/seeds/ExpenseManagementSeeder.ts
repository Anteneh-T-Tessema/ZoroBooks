import { EntityManager } from '@mikro-orm/core';

export class ExpenseManagementSeeder {
  constructor(private em: EntityManager) {}

  async seed(organizationId: string): Promise<void> {
    await this.seedExpenseCategories(organizationId);
    await this.seedMileageRates(organizationId);
    await this.seedExpensePolicies(organizationId);
    await this.seedApprovalWorkflows(organizationId);
  }

  private async seedExpenseCategories(organizationId: string): Promise<void> {
    const categories = [
      // Travel & Transportation
      {
        name: 'Travel & Transportation',
        description: 'All travel and transportation related expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6100'
      },
      {
        name: 'Airfare',
        description: 'Flight tickets and airline fees',
        parentCategoryName: 'Travel & Transportation',
        requiresReceipt: true,
        maxAmount: 5000,
        taxDeductible: true,
        glAccountCode: '6101'
      },
      {
        name: 'Ground Transportation',
        description: 'Taxi, rideshare, public transit, rental cars',
        parentCategoryName: 'Travel & Transportation',
        requiresReceipt: true,
        maxAmount: 500,
        taxDeductible: true,
        glAccountCode: '6102'
      },
      {
        name: 'Mileage',
        description: 'Personal vehicle mileage reimbursement',
        parentCategoryName: 'Travel & Transportation',
        requiresReceipt: false,
        taxDeductible: true,
        glAccountCode: '6103'
      },
      {
        name: 'Parking & Tolls',
        description: 'Parking fees and toll charges',
        parentCategoryName: 'Travel & Transportation',
        requiresReceipt: true,
        maxAmount: 100,
        taxDeductible: true,
        glAccountCode: '6104'
      },

      // Meals & Entertainment
      {
        name: 'Meals & Entertainment',
        description: 'Business meals and entertainment expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6200'
      },
      {
        name: 'Business Meals',
        description: 'Meals with clients, prospects, or colleagues',
        parentCategoryName: 'Meals & Entertainment',
        requiresReceipt: true,
        maxAmount: 200,
        taxDeductible: true,
        glAccountCode: '6201'
      },
      {
        name: 'Client Entertainment',
        description: 'Entertainment expenses for clients',
        parentCategoryName: 'Meals & Entertainment',
        requiresReceipt: true,
        maxAmount: 500,
        taxDeductible: true,
        glAccountCode: '6202'
      },

      // Accommodation
      {
        name: 'Accommodation',
        description: 'Hotel and lodging expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6300'
      },
      {
        name: 'Hotel',
        description: 'Hotel accommodation',
        parentCategoryName: 'Accommodation',
        requiresReceipt: true,
        maxAmount: 300,
        taxDeductible: true,
        glAccountCode: '6301'
      },
      {
        name: 'Vacation Rental',
        description: 'Airbnb, VRBO, and other vacation rentals',
        parentCategoryName: 'Accommodation',
        requiresReceipt: true,
        maxAmount: 400,
        taxDeductible: true,
        glAccountCode: '6302'
      },

      // Office Supplies & Equipment
      {
        name: 'Office Supplies & Equipment',
        description: 'Office supplies and equipment purchases',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6400'
      },
      {
        name: 'Office Supplies',
        description: 'Stationery, paper, pens, etc.',
        parentCategoryName: 'Office Supplies & Equipment',
        requiresReceipt: true,
        maxAmount: 100,
        taxDeductible: true,
        glAccountCode: '6401'
      },
      {
        name: 'Computer Equipment',
        description: 'Laptops, monitors, keyboards, etc.',
        parentCategoryName: 'Office Supplies & Equipment',
        requiresReceipt: true,
        maxAmount: 2000,
        taxDeductible: true,
        glAccountCode: '6402'
      },
      {
        name: 'Software & Subscriptions',
        description: 'Software licenses and subscriptions',
        parentCategoryName: 'Office Supplies & Equipment',
        requiresReceipt: true,
        maxAmount: 500,
        taxDeductible: true,
        glAccountCode: '6403'
      },

      // Communications
      {
        name: 'Communications',
        description: 'Phone, internet, and communication expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6500'
      },
      {
        name: 'Mobile Phone',
        description: 'Mobile phone bills and expenses',
        parentCategoryName: 'Communications',
        requiresReceipt: true,
        maxAmount: 150,
        taxDeductible: true,
        glAccountCode: '6501'
      },
      {
        name: 'Internet',
        description: 'Internet service charges',
        parentCategoryName: 'Communications',
        requiresReceipt: true,
        maxAmount: 100,
        taxDeductible: true,
        glAccountCode: '6502'
      },

      // Training & Development
      {
        name: 'Training & Development',
        description: 'Professional development and training expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6600'
      },
      {
        name: 'Conference & Events',
        description: 'Conference registration and event fees',
        parentCategoryName: 'Training & Development',
        requiresReceipt: true,
        maxAmount: 1000,
        taxDeductible: true,
        glAccountCode: '6601'
      },
      {
        name: 'Training Courses',
        description: 'Online courses and training programs',
        parentCategoryName: 'Training & Development',
        requiresReceipt: true,
        maxAmount: 500,
        taxDeductible: true,
        glAccountCode: '6602'
      },
      {
        name: 'Books & Materials',
        description: 'Educational books and materials',
        parentCategoryName: 'Training & Development',
        requiresReceipt: true,
        maxAmount: 200,
        taxDeductible: true,
        glAccountCode: '6603'
      },

      // Marketing & Advertising
      {
        name: 'Marketing & Advertising',
        description: 'Marketing and advertising expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: true,
        glAccountCode: '6700'
      },
      {
        name: 'Online Advertising',
        description: 'Google Ads, Facebook Ads, etc.',
        parentCategoryName: 'Marketing & Advertising',
        requiresReceipt: true,
        maxAmount: 1000,
        taxDeductible: true,
        glAccountCode: '6701'
      },
      {
        name: 'Print Materials',
        description: 'Brochures, business cards, flyers',
        parentCategoryName: 'Marketing & Advertising',
        requiresReceipt: true,
        maxAmount: 300,
        taxDeductible: true,
        glAccountCode: '6702'
      },

      // Miscellaneous
      {
        name: 'Miscellaneous',
        description: 'Other business expenses',
        allowSubcategories: true,
        requiresReceipt: true,
        taxDeductible: false,
        glAccountCode: '6800'
      },
      {
        name: 'Bank Fees',
        description: 'Banking and financial service fees',
        parentCategoryName: 'Miscellaneous',
        requiresReceipt: true,
        maxAmount: 50,
        taxDeductible: true,
        glAccountCode: '6801'
      },
      {
        name: 'Professional Services',
        description: 'Legal, accounting, consulting fees',
        parentCategoryName: 'Miscellaneous',
        requiresReceipt: true,
        maxAmount: 2000,
        taxDeductible: true,
        glAccountCode: '6802'
      }
    ];

    const categoryMap = new Map<string, string>();

    // First pass: create parent categories
    for (const categoryData of categories.filter(c => !c.parentCategoryName)) {
      const category = this.em.create('ExpenseCategory', {
        id: this.generateId(),
        organizationId,
        name: categoryData.name,
        description: categoryData.description,
        allowSubcategories: categoryData.allowSubcategories,
        requiresReceipt: categoryData.requiresReceipt,
        maxAmount: categoryData.maxAmount,
        taxDeductible: categoryData.taxDeductible,
        glAccountCode: categoryData.glAccountCode,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await this.em.persistAndFlush(category);
      categoryMap.set(categoryData.name, category.id);
    }

    // Second pass: create subcategories
    for (const categoryData of categories.filter(c => c.parentCategoryName)) {
      const parentId = categoryMap.get(categoryData.parentCategoryName!);
      if (!parentId) continue;

      const category = this.em.create('ExpenseCategory', {
        id: this.generateId(),
        organizationId,
        name: categoryData.name,
        description: categoryData.description,
        parentCategoryId: parentId,
        allowSubcategories: categoryData.allowSubcategories || false,
        requiresReceipt: categoryData.requiresReceipt,
        maxAmount: categoryData.maxAmount,
        taxDeductible: categoryData.taxDeductible,
        glAccountCode: categoryData.glAccountCode,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await this.em.persistAndFlush(category);
      categoryMap.set(categoryData.name, category.id);
    }
  }

  private async seedMileageRates(organizationId: string): Promise<void> {
    const currentYear = new Date().getFullYear();
    
    const mileageRates = [
      {
        name: `IRS Standard Mileage Rate ${currentYear}`,
        ratePerMile: 0.67, // 2024 IRS rate - update annually
        currency: 'USD',
        vehicleType: 'Standard Vehicle',
        effectiveDate: new Date(`${currentYear}-01-01`),
        isDefault: true,
        description: 'IRS standard mileage rate for business use of personal vehicle'
      },
      {
        name: 'Motorcycle Rate',
        ratePerMile: 0.60,
        currency: 'USD',
        vehicleType: 'Motorcycle',
        effectiveDate: new Date(`${currentYear}-01-01`),
        isDefault: false,
        description: 'Mileage rate for motorcycle business use'
      },
      {
        name: 'High-Efficiency Vehicle Rate',
        ratePerMile: 0.70,
        currency: 'USD',
        vehicleType: 'Hybrid/Electric',
        effectiveDate: new Date(`${currentYear}-01-01`),
        isDefault: false,
        description: 'Enhanced rate for hybrid and electric vehicles'
      }
    ];

    for (const rateData of mileageRates) {
      const rate = this.em.create('MileageRate', {
        id: this.generateId(),
        organizationId,
        ...rateData,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await this.em.persistAndFlush(rate);
    }
  }

  private async seedExpensePolicies(organizationId: string): Promise<void> {
    const policies = [
      {
        name: 'Receipt Requirement Policy',
        description: 'Requires receipts for expenses over $25',
        policyType: 'RECEIPT_REQUIREMENT',
        conditions: [
          {
            field: 'amount',
            operator: 'GREATER_THAN',
            value: 25
          }
        ],
        actions: [
          {
            type: 'REQUIRE_RECEIPT',
            message: 'Receipt is required for expenses over $25'
          }
        ],
        severity: 'HIGH',
        autoEnforce: true
      },
      {
        name: 'Meal Expense Limit',
        description: 'Limits individual meal expenses to $75',
        policyType: 'AMOUNT_LIMIT',
        conditions: [
          {
            field: 'categoryName',
            operator: 'CONTAINS',
            value: 'Meal'
          }
        ],
        actions: [
          {
            type: 'AMOUNT_LIMIT',
            value: 75,
            message: 'Individual meal expenses cannot exceed $75'
          }
        ],
        severity: 'MEDIUM',
        autoEnforce: true
      },
      {
        name: 'High-Value Expense Approval',
        description: 'Requires manager approval for expenses over $500',
        policyType: 'APPROVAL_THRESHOLD',
        conditions: [
          {
            field: 'amount',
            operator: 'GREATER_THAN',
            value: 500
          }
        ],
        actions: [
          {
            type: 'REQUIRE_APPROVAL',
            approverRole: 'MANAGER',
            message: 'Manager approval required for expenses over $500'
          }
        ],
        severity: 'HIGH',
        autoEnforce: true
      },
      {
        name: 'Travel Expense Documentation',
        description: 'Requires business purpose for all travel expenses',
        policyType: 'CUSTOM',
        conditions: [
          {
            field: 'categoryName',
            operator: 'CONTAINS',
            value: 'Travel'
          }
        ],
        actions: [
          {
            type: 'REQUIRE_FIELD',
            field: 'businessPurpose',
            message: 'Business purpose is required for all travel expenses'
          }
        ],
        severity: 'MEDIUM',
        autoEnforce: true
      },
      {
        name: 'Entertainment Expense Limit',
        description: 'Limits entertainment expenses to $200 per event',
        policyType: 'AMOUNT_LIMIT',
        conditions: [
          {
            field: 'categoryName',
            operator: 'CONTAINS',
            value: 'Entertainment'
          }
        ],
        actions: [
          {
            type: 'AMOUNT_LIMIT',
            value: 200,
            message: 'Entertainment expenses cannot exceed $200 per event'
          }
        ],
        severity: 'MEDIUM',
        autoEnforce: true
      },
      {
        name: 'Personal Expense Detection',
        description: 'Flags potentially personal expenses for review',
        policyType: 'CUSTOM',
        conditions: [
          {
            field: 'merchantCategory',
            operator: 'IN',
            value: ['grocery', 'pharmacy', 'gas_station', 'retail']
          }
        ],
        actions: [
          {
            type: 'FLAG_FOR_REVIEW',
            message: 'This expense may be personal in nature. Please verify business purpose.'
          }
        ],
        severity: 'LOW',
        autoEnforce: false
      }
    ];

    for (const policyData of policies) {
      const policy = this.em.create('ExpensePolicy', {
        id: this.generateId(),
        organizationId,
        name: policyData.name,
        description: policyData.description,
        policyType: policyData.policyType,
        conditions: policyData.conditions,
        actions: policyData.actions,
        severity: policyData.severity,
        autoEnforce: policyData.autoEnforce,
        isActive: true,
        createdBy: 'system',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await this.em.persistAndFlush(policy);
    }
  }

  private async seedApprovalWorkflows(organizationId: string): Promise<void> {
    // Get a sample user for approver (in real implementation, this would be actual users)
    const sampleUser = await this.em.findOne('User', { organizationId });
    if (!sampleUser) return;

    const workflows = [
      {
        name: 'Standard Expense Approval',
        description: 'Standard approval workflow for regular expenses',
        triggerConditions: [
          {
            type: 'AMOUNT_THRESHOLD',
            operator: 'GREATER_THAN',
            field: 'amount',
            value: 100
          }
        ],
        steps: [
          {
            stepNumber: 1,
            stepName: 'Manager Approval',
            approverId: sampleUser.id,
            approverName: sampleUser.name || 'Manager',
            approverEmail: sampleUser.email,
            approverRole: 'MANAGER',
            timeoutHours: 48,
            allowDelegation: true
          }
        ]
      },
      {
        name: 'High-Value Expense Approval',
        description: 'Multi-level approval for high-value expenses',
        triggerConditions: [
          {
            type: 'AMOUNT_THRESHOLD',
            operator: 'GREATER_THAN',
            field: 'amount',
            value: 1000
          }
        ],
        steps: [
          {
            stepNumber: 1,
            stepName: 'Manager Approval',
            approverId: sampleUser.id,
            approverName: sampleUser.name || 'Manager',
            approverEmail: sampleUser.email,
            approverRole: 'MANAGER',
            timeoutHours: 24,
            allowDelegation: true
          },
          {
            stepNumber: 2,
            stepName: 'Director Approval',
            approverId: sampleUser.id,
            approverName: sampleUser.name || 'Director',
            approverEmail: sampleUser.email,
            approverRole: 'DIRECTOR',
            timeoutHours: 48,
            allowDelegation: false
          }
        ]
      },
      {
        name: 'Travel Expense Approval',
        description: 'Specialized approval workflow for travel expenses',
        triggerConditions: [
          {
            type: 'CATEGORY',
            operator: 'CONTAINS',
            field: 'categoryName',
            value: 'Travel'
          }
        ],
        steps: [
          {
            stepNumber: 1,
            stepName: 'Travel Manager Approval',
            approverId: sampleUser.id,
            approverName: sampleUser.name || 'Travel Manager',
            approverEmail: sampleUser.email,
            approverRole: 'TRAVEL_MANAGER',
            timeoutHours: 72,
            allowDelegation: true
          }
        ]
      }
    ];

    for (const workflowData of workflows) {
      const workflow = this.em.create('ApprovalWorkflow', {
        id: this.generateId(),
        organizationId,
        name: workflowData.name,
        description: workflowData.description,
        triggerConditions: workflowData.triggerConditions,
        isActive: true,
        priority: 1,
        createdBy: sampleUser.id,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await this.em.persistAndFlush(workflow);

      // Create workflow steps
      for (const stepData of workflowData.steps) {
        const step = this.em.create('ApprovalWorkflowStep', {
          id: this.generateId(),
          workflowId: workflow.id,
          stepNumber: stepData.stepNumber,
          stepName: stepData.stepName,
          approverId: stepData.approverId,
          approverName: stepData.approverName,
          approverEmail: stepData.approverEmail,
          approverRole: stepData.approverRole,
          timeoutHours: stepData.timeoutHours,
          allowDelegation: stepData.allowDelegation,
          isOptional: false,
          createdAt: new Date(),
          updatedAt: new Date()
        });

        await this.em.persistAndFlush(step);
      }
    }
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}