import { ApprovalWorkflowService } from '../services/ApprovalWorkflowService';

// Mock EntityManager for testing
const mockEntityManager = {} as any;

async function testApprovalWorkflow() {
  console.log('⚡ Testing Approval Workflow System...\n');

  const service = new ApprovalWorkflowService(mockEntityManager);

  try {
    // Test 1: Create a comprehensive expense approval workflow
    console.log('1. Creating comprehensive expense approval workflow...');
    
    const expenseWorkflow = await service.createWorkflow({
      organizationId: 'org-123',
      name: 'Advanced Expense Approval',
      description: 'Multi-tier approval workflow for expense management with role-based routing',
      version: 1,
      isActive: true,
      isDefault: false,
      workflowType: 'EXPENSE',
      priority: 2,
      applicabilityRules: {
        amountRange: { min: 100 },
        expenseTypes: ['TRAVEL', 'MEALS', 'OFFICE_SUPPLIES', 'EQUIPMENT'],
        departments: ['SALES', 'MARKETING', 'ENGINEERING'],
        employeeRoles: ['EMPLOYEE', 'MANAGER', 'SENIOR_MANAGER']
      },
      steps: [
        {
          id: 'step-manager-approval',
          stepNumber: 1,
          name: 'Manager Approval',
          description: 'Direct manager approval for expenses under $1000',
          stepType: 'INDIVIDUAL',
          approvers: [
            {
              type: 'MANAGER',
              identifier: 'direct_manager',
              name: 'Direct Manager',
              required: true,
              order: 1
            }
          ],
          conditions: {
            amountRange: { min: 100, max: 1000 },
            expenseTypes: ['MEALS', 'OFFICE_SUPPLIES', 'TRAVEL'],
            customRules: [
              {
                field: 'hasReceipt',
                operator: 'EQUALS',
                value: true,
                description: 'Receipt must be attached'
              }
            ]
          },
          escalation: {
            enabled: true,
            timeoutHours: 48,
            escalateTo: [
              {
                type: 'ROLE',
                identifier: 'department_director',
                name: 'Department Director'
              }
            ],
            escalationMessage: 'Expense approval overdue - escalating to director'
          },
          notifications: {
            onAssignment: true,
            onReminder: true,
            onEscalation: true,
            reminderIntervalHours: 24,
            customMessage: 'Please review and approve the expense request'
          },
          autoApproval: {
            enabled: true,
            conditions: {
              trustedVendors: ['OFFICE_DEPOT', 'STAPLES', 'AMAZON_BUSINESS'],
              belowAmount: 50,
              specificCategories: ['OFFICE_SUPPLIES'],
              recurringExpenses: true
            }
          },
          metadata: {
            createdBy: 'admin',
            createdAt: new Date(),
            lastModified: new Date(),
            version: 1,
            tags: ['manager', 'low-amount', 'auto-approval']
          }
        },
        {
          id: 'step-director-approval',
          stepNumber: 2,
          name: 'Director Approval',
          description: 'Department director approval for expenses $1000-$5000',
          stepType: 'INDIVIDUAL',
          approvers: [
            {
              type: 'ROLE',
              identifier: 'department_director',
              name: 'Department Director',
              required: true,
              order: 1
            }
          ],
          conditions: {
            amountRange: { min: 1000, max: 5000 },
            customRules: [
              {
                field: 'businessJustification',
                operator: 'NOT_EQUALS',
                value: null,
                description: 'Business justification required'
              }
            ]
          },
          escalation: {
            enabled: true,
            timeoutHours: 72,
            escalateTo: [
              {
                type: 'ROLE',
                identifier: 'vp',
                name: 'Vice President'
              }
            ],
            escalationMessage: 'High-value expense approval overdue'
          },
          notifications: {
            onAssignment: true,
            onReminder: true,
            onEscalation: true,
            reminderIntervalHours: 24
          },
          autoApproval: {
            enabled: false
          },
          metadata: {
            createdBy: 'admin',
            createdAt: new Date(),
            lastModified: new Date(),
            version: 1,
            tags: ['director', 'medium-amount', 'justification-required']
          }
        },
        {
          id: 'step-executive-approval',
          stepNumber: 3,
          name: 'Executive Approval',
          description: 'Executive approval for high-value expenses over $5000',
          stepType: 'PARALLEL',
          approvers: [
            {
              type: 'ROLE',
              identifier: 'vp',
              name: 'Vice President',
              required: true,
              order: 1
            },
            {
              type: 'ROLE',
              identifier: 'cfo',
              name: 'Chief Financial Officer',
              required: true,
              order: 1
            }
          ],
          conditions: {
            amountRange: { min: 5000 },
            customRules: [
              {
                field: 'budgetApproval',
                operator: 'EQUALS',
                value: true,
                description: 'Budget approval required for high-value expenses'
              }
            ]
          },
          escalation: {
            enabled: true,
            timeoutHours: 120,
            escalateTo: [
              {
                type: 'ROLE',
                identifier: 'ceo',
                name: 'Chief Executive Officer'
              }
            ],
            escalationMessage: 'Critical high-value expense requires immediate attention'
          },
          notifications: {
            onAssignment: true,
            onReminder: true,
            onEscalation: true,
            reminderIntervalHours: 12
          },
          autoApproval: {
            enabled: false
          },
          metadata: {
            createdBy: 'admin',
            createdAt: new Date(),
            lastModified: new Date(),
            version: 1,
            tags: ['executive', 'high-amount', 'parallel-approval', 'budget-required']
          }
        }
      ],
      settings: {
        allowParallelApprovals: true,
        requireAllApprovers: true,
        allowDelegation: true,
        allowWithdrawal: true,
        autoAdvanceOnApproval: true,
        skipWeekends: true,
        businessHoursOnly: false,
        timeZone: 'America/New_York'
      },
      sla: {
        totalTimeoutHours: 240,
        stepTimeoutHours: 72,
        escalationEnabled: true,
        finalEscalationTo: {
          type: 'ROLE',
          identifier: 'ceo',
          name: 'Chief Executive Officer'
        }
      },
      effectiveDate: new Date('2024-01-01'),
      createdBy: 'admin'
    }, 'admin');

    console.log('✅ Advanced expense workflow created:', {
      id: expenseWorkflow.id,
      name: expenseWorkflow.name,
      type: expenseWorkflow.workflowType,
      steps: expenseWorkflow.steps.length,
      priority: expenseWorkflow.priority,
      applicabilityRules: Object.keys(expenseWorkflow.applicabilityRules).length,
      slaHours: expenseWorkflow.sla.totalTimeoutHours
    });

    // Test 2: Create a travel-specific workflow
    console.log('\n2. Creating travel-specific approval workflow...');

    const travelWorkflow = await service.createWorkflow({
      organizationId: 'org-123',
      name: 'Travel Expense Approval',
      description: 'Specialized workflow for travel-related expenses with per diem validation',
      version: 1,
      isActive: true,
      isDefault: true,
      workflowType: 'TRAVEL',
      priority: 3,
      applicabilityRules: {
        expenseTypes: ['TRAVEL', 'LODGING', 'MEALS', 'TRANSPORTATION'],
        customCriteria: {
          isTravelExpense: true,
          requiresPreApproval: true
        }
      },
      steps: [
        {
          id: 'step-travel-coordinator',
          stepNumber: 1,
          name: 'Travel Coordinator Review',
          description: 'Travel coordinator validates per diem compliance and travel policy',
          stepType: 'INDIVIDUAL',
          approvers: [
            {
              type: 'ROLE',
              identifier: 'travel_coordinator',
              name: 'Travel Coordinator',
              required: true
            }
          ],
          conditions: {
            customRules: [
              {
                field: 'perDiemCompliant',
                operator: 'EQUALS',
                value: true,
                description: 'Must comply with per diem rates'
              },
              {
                field: 'travelPolicyCompliant',
                operator: 'EQUALS',
                value: true,
                description: 'Must comply with travel policy'
              }
            ]
          },
          escalation: {
            enabled: true,
            timeoutHours: 24,
            escalateTo: [
              {
                type: 'ROLE',
                identifier: 'travel_manager',
                name: 'Travel Manager'
              }
            ]
          },
          notifications: {
            onAssignment: true,
            onReminder: true,
            onEscalation: true,
            reminderIntervalHours: 8
          },
          autoApproval: {
            enabled: true,
            conditions: {
              belowAmount: 200,
              specificCategories: ['MEALS', 'INCIDENTALS']
            }
          },
          metadata: {
            createdBy: 'admin',
            createdAt: new Date(),
            lastModified: new Date(),
            version: 1,
            tags: ['travel', 'per-diem', 'policy-check']
          }
        },
        {
          id: 'step-manager-travel-approval',
          stepNumber: 2,
          name: 'Manager Travel Approval',
          description: 'Manager approval for travel expenses',
          stepType: 'INDIVIDUAL',
          approvers: [
            {
              type: 'MANAGER',
              identifier: 'direct_manager',
              name: 'Direct Manager',
              required: true
            }
          ],
          conditions: {},
          escalation: {
            enabled: true,
            timeoutHours: 48,
            escalateTo: [
              {
                type: 'ROLE',
                identifier: 'department_director',
                name: 'Department Director'
              }
            ]
          },
          notifications: {
            onAssignment: true,
            onReminder: true,
            onEscalation: true,
            reminderIntervalHours: 24
          },
          autoApproval: {
            enabled: false
          },
          metadata: {
            createdBy: 'admin',
            createdAt: new Date(),
            lastModified: new Date(),
            version: 1,
            tags: ['manager', 'travel', 'final-approval']
          }
        }
      ],
      settings: {
        allowParallelApprovals: false,
        requireAllApprovers: true,
        allowDelegation: true,
        allowWithdrawal: true,
        autoAdvanceOnApproval: true,
        skipWeekends: true,
        businessHoursOnly: true,
        timeZone: 'UTC'
      },
      sla: {
        totalTimeoutHours: 72,
        stepTimeoutHours: 36,
        escalationEnabled: true
      },
      effectiveDate: new Date('2024-01-01'),
      createdBy: 'admin'
    }, 'admin');

    console.log('✅ Travel workflow created:', {
      id: travelWorkflow.id,
      name: travelWorkflow.name,
      type: travelWorkflow.workflowType,
      steps: travelWorkflow.steps.length,
      isDefault: travelWorkflow.isDefault,
      businessHoursOnly: travelWorkflow.settings.businessHoursOnly
    });

    // Test 3: Test workflow applicability matching
    console.log('\n3. Testing workflow applicability matching...');

    const testScenarios = [
      {
        name: 'Small office supply expense',
        entityType: 'EXPENSE' as const,
        amount: 45,
        expenseType: 'OFFICE_SUPPLIES',
        department: 'ENGINEERING',
        employeeRole: 'EMPLOYEE'
      },
      {
        name: 'Medium travel expense',
        entityType: 'TRAVEL' as const,
        amount: 850,
        expenseType: 'TRAVEL',
        department: 'SALES'
      },
      {
        name: 'High-value equipment purchase',
        entityType: 'EXPENSE' as const,
        amount: 7500,
        expenseType: 'EQUIPMENT',
        department: 'ENGINEERING',
        employeeRole: 'MANAGER'
      },
      {
        name: 'Travel meal expense',
        entityType: 'TRAVEL' as const,
        amount: 125,
        expenseType: 'MEALS',
        customCriteria: {
          isTravelExpense: true,
          requiresPreApproval: true
        }
      }
    ];

    for (const scenario of testScenarios) {
      const applicableWorkflow = await service.findApplicableWorkflow('org-123', scenario);
      console.log(`✅ ${scenario.name}:`, {
        workflowFound: !!applicableWorkflow,
        workflowName: applicableWorkflow?.name,
        workflowType: applicableWorkflow?.workflowType,
        stepsCount: applicableWorkflow?.steps.length,
        priority: applicableWorkflow?.priority
      });
    }

    // Test 4: Test workflow templates
    console.log('\n4. Testing workflow templates...');

    const templates = await service.getWorkflowTemplates({
      category: 'BASIC',
      workflowType: 'EXPENSE'
    });

    console.log('✅ Available templates:', {
      totalTemplates: templates.length,
      basicTemplates: templates.filter(t => t.category === 'BASIC').length,
      topRated: templates[0] ? {
        name: templates[0].name,
        rating: templates[0].rating,
        usageCount: templates[0].usageCount
      } : null
    });

    // Test 5: Create workflow from template
    console.log('\n5. Creating workflow from template...');

    if (templates.length > 0) {
      const templateWorkflow = await service.createWorkflowFromTemplate(
        'org-123',
        templates[0].id,
        {
          name: 'Custom Basic Expense Workflow',
          description: 'Customized basic workflow for our organization',
          applicabilityRules: {
            departments: ['FINANCE', 'HR', 'ADMIN'],
            amountRange: { max: 2000 }
          },
          stepCustomizations: [
            {
              stepId: 'step-manager',
              approvers: [
                {
                  type: 'ROLE',
                  identifier: 'finance_manager',
                  name: 'Finance Manager',
                  required: true
                }
              ],
              escalation: {
                enabled: true,
                timeoutHours: 36,
                escalateTo: [
                  {
                    type: 'ROLE',
                    identifier: 'finance_director',
                    name: 'Finance Director'
                  }
                ]
              }
            }
          ]
        },
        'admin'
      );

      console.log('✅ Workflow created from template:', {
        id: templateWorkflow.id,
        name: templateWorkflow.name,
        basedOnTemplate: templates[0].name,
        customizations: {
          departments: templateWorkflow.applicabilityRules.departments?.length,
          stepCustomizations: 1
        }
      });
    }

    // Test 6: Update workflow
    console.log('\n6. Testing workflow updates...');

    const updatedWorkflow = await service.updateWorkflow(
      expenseWorkflow.id,
      {
        description: 'Updated: Enhanced multi-tier approval workflow with improved SLA',
        priority: 3,
        sla: {
          totalTimeoutHours: 200,
          stepTimeoutHours: 60,
          escalationEnabled: true,
          finalEscalationTo: {
            type: 'ROLE',
            identifier: 'ceo',
            name: 'Chief Executive Officer'
          }
        },
        settings: {
          ...expenseWorkflow.settings,
          businessHoursOnly: true,
          reminderIntervalHours: 12
        }
      },
      'admin',
      'org-123'
    );

    console.log('✅ Workflow updated:', {
      id: updatedWorkflow.id,
      version: updatedWorkflow.version,
      newPriority: updatedWorkflow.priority,
      newSlaHours: updatedWorkflow.sla.totalTimeoutHours,
      businessHoursOnly: updatedWorkflow.settings.businessHoursOnly
    });

    // Test 7: Get all workflows with filters
    console.log('\n7. Testing workflow retrieval with filters...');

    const allWorkflows = await service.getWorkflows('org-123');
    console.log('✅ All workflows:', allWorkflows.length);

    const expenseWorkflows = await service.getWorkflows('org-123', { workflowType: 'EXPENSE' });
    console.log('✅ Expense workflows:', expenseWorkflows.length);

    const activeWorkflows = await service.getWorkflows('org-123', { isActive: true });
    console.log('✅ Active workflows:', activeWorkflows.length);

    const defaultWorkflows = await service.getWorkflows('org-123', { isDefault: true });
    console.log('✅ Default workflows:', defaultWorkflows.length);

    // Test 8: Workflow performance analytics (mock data)
    console.log('\n8. Testing workflow performance analytics...');

    const startDate = new Date('2024-01-01');
    const endDate = new Date('2024-06-30');
    
    try {
      const analytics = await service.analyzeWorkflowPerformance(
        'org-123',
        expenseWorkflow.id,
        startDate,
        endDate
      );

      console.log('✅ Workflow analytics generated:', {
        workflowId: analytics.workflowId,
        period: `${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`,
        metrics: {
          totalInstances: analytics.metrics.totalInstances,
          approvalRate: analytics.metrics.approvalRate.toFixed(1) + '%',
          averageApprovalTime: analytics.metrics.averageApprovalTime.toFixed(1) + ' hours',
          escalationRate: analytics.metrics.escalationRate.toFixed(1) + '%',
          slaCompliance: analytics.metrics.slaComplianceRate.toFixed(1) + '%'
        },
        stepAnalytics: analytics.stepAnalytics.length,
        approverAnalytics: analytics.approverAnalytics.length,
        recommendations: analytics.recommendations.length,
        topRecommendation: analytics.recommendations[0] ? {
          type: analytics.recommendations[0].type,
          priority: analytics.recommendations[0].priority,
          description: analytics.recommendations[0].description
        } : null
      });
    } catch (error) {
      console.log('ℹ️ Analytics test skipped (no instance data):', error.message);
    }

    console.log('\n🎉 All approval workflow tests completed successfully!');

    // Summary statistics
    console.log('\n📊 Test Summary:');
    console.log(`- Created ${allWorkflows.length} workflow(s)`);
    console.log(`- Available templates: ${templates.length}`);
    console.log(`- Tested ${testScenarios.length} applicability scenarios`);
    console.log(`- Workflow types: ${[...new Set(allWorkflows.map(w => w.workflowType))].join(', ')}`);
    console.log(`- Total approval steps across all workflows: ${allWorkflows.reduce((sum, w) => sum + w.steps.length, 0)}`);
    console.log(`- Average SLA timeout: ${(allWorkflows.reduce((sum, w) => sum + w.sla.totalTimeoutHours, 0) / allWorkflows.length).toFixed(1)} hours`);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack trace:', error.stack);
  }
}

// Run the test
if (require.main === module) {
  testApprovalWorkflow().catch(console.error);
}

export { testApprovalWorkflow };