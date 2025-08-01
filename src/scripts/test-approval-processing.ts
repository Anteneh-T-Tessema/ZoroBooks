import { ApprovalProcessingService } from '../services/ApprovalProcessingService';

// Mock EntityManager for testing
const mockEntityManager = {} as any;

async function testApprovalProcessing() {
  console.log('⚡ Testing Approval Processing Engine...\n');

  const service = new ApprovalProcessingService(mockEntityManager);

  try {
    // Test 1: Start approval process for expense
    console.log('1. Starting approval process for expense...');
    
    const expenseApproval = await service.startApprovalProcess(
      'org-123',
      'EXPENSE',
      'expense-001',
      'emp-456',
      'John Smith',
      {
        amount: 1250,
        currency: 'USD',
        expenseType: 'TRAVEL',
        category: 'MEALS',
        department: 'SALES',
        employeeRole: 'EMPLOYEE',
        location: 'New York',
        vendor: 'Restaurant ABC',
        customCriteria: {
          hasReceipt: true,
          businessJustification: 'Client dinner meeting',
          isRecurring: false
        }
      }
    );

    console.log('✅ Expense approval process started:', {
      instanceId: expenseApproval.instance.id,
      workflowId: expenseApproval.instance.workflowId,
      currentStep: expenseApproval.nextStep?.stepName,
      assignedTo: expenseApproval.nextStep?.assignedTo.length,
      priority: expenseApproval.instance.priority,
      dueDate: expenseApproval.instance.dueDate.toISOString().split('T')[0],
      notifications: expenseApproval.notifications.length
    });

    // Test 2: Start approval process for high-value equipment
    console.log('\n2. Starting approval process for high-value equipment...');
    
    const equipmentApproval = await service.startApprovalProcess(
      'org-123',
      'EXPENSE',
      'expense-002',
      'emp-789',
      'Jane Doe',
      {
        amount: 8500,
        currency: 'USD',
        expenseType: 'EQUIPMENT',
        category: 'COMPUTER_HARDWARE',
        department: 'ENGINEERING',
        employeeRole: 'MANAGER',
        vendor: 'Dell Technologies',
        customCriteria: {
          hasReceipt: true,
          businessJustification: 'New development workstation for team expansion',
          budgetApproval: true,
          isRecurring: false
        }
      }
    );

    console.log('✅ Equipment approval process started:', {
      instanceId: equipmentApproval.instance.id,
      currentStep: equipmentApproval.nextStep?.stepName,
      priority: equipmentApproval.instance.priority,
      totalAmount: equipmentApproval.instance.totalAmount,
      assignedTo: equipmentApproval.nextStep?.assignedTo.map(a => a.name)
    });

    // Test 3: Start travel approval process
    console.log('\n3. Starting travel approval process...');
    
    const travelApproval = await service.startApprovalProcess(
      'org-123',
      'TRAVEL',
      'travel-001',
      'emp-101',
      'Mike Johnson',
      {
        amount: 2800,
        currency: 'USD',
        expenseType: 'TRAVEL',
        category: 'BUSINESS_TRAVEL',
        department: 'SALES',
        location: 'San Francisco',
        customCriteria: {
          isTravelExpense: true,
          requiresPreApproval: true,
          perDiemCompliant: true,
          travelPolicyCompliant: true
        }
      }
    );

    console.log('✅ Travel approval process started:', {
      instanceId: travelApproval.instance.id,
      currentStep: travelApproval.nextStep?.stepName,
      workflowType: 'TRAVEL',
      assignedTo: travelApproval.nextStep?.assignedTo.map(a => a.name)
    });

    // Test 4: Process approval actions
    console.log('\n4. Processing approval actions...');

    // Approve the expense (first step)
    const expenseApprovalAction = await service.processApprovalAction('org-123', {
      instanceId: expenseApproval.instance.id,
      stepId: expenseApproval.instance.currentStepId,
      approverId: 'manager-001',
      approverName: 'Sarah Manager',
      action: 'APPROVE',
      comments: 'Approved - valid business expense with proper documentation'
    });

    console.log('✅ Expense approved by manager:', {
      instanceId: expenseApprovalAction.instance.id,
      status: expenseApprovalAction.instance.status,
      nextStep: expenseApprovalAction.nextStep?.stepName,
      finalStatus: expenseApprovalAction.finalStatus,
      notifications: expenseApprovalAction.notifications.length
    });

    // Escalate the equipment approval
    const equipmentEscalation = await service.processApprovalAction('org-123', {
      instanceId: equipmentApproval.instance.id,
      stepId: equipmentApproval.instance.currentStepId,
      approverId: 'director-001',
      approverName: 'Tom Director',
      action: 'ESCALATE',
      comments: 'Escalating to executive team due to high value and budget implications'
    });

    console.log('✅ Equipment approval escalated:', {
      instanceId: equipmentEscalation.instance.id,
      status: equipmentEscalation.instance.status,
      nextStep: equipmentEscalation.nextStep?.stepName,
      assignedTo: equipmentEscalation.nextStep?.assignedTo.map(a => a.name)
    });

    // Request additional information for travel
    const travelInfoRequest = await service.processApprovalAction('org-123', {
      instanceId: travelApproval.instance.id,
      stepId: travelApproval.instance.currentStepId,
      approverId: 'travel-coord-001',
      approverName: 'Lisa Travel Coordinator',
      action: 'REQUEST_INFO',
      comments: 'Need additional details about the travel itinerary',
      requestedInfo: {
        questions: [
          'Please provide detailed travel itinerary',
          'Confirm hotel booking details',
          'Specify client meeting agenda'
        ],
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) // 3 days
      }
    });

    console.log('✅ Travel info requested:', {
      instanceId: travelInfoRequest.instance.id,
      status: travelInfoRequest.instance.status,
      notifications: travelInfoRequest.notifications.length,
      requestedQuestions: 3
    });

    // Test 5: Delegation
    console.log('\n5. Testing approval delegation...');

    // Start another expense for delegation test
    const delegationTestApproval = await service.startApprovalProcess(
      'org-123',
      'EXPENSE',
      'expense-003',
      'emp-202',
      'Alice Brown',
      {
        amount: 450,
        currency: 'USD',
        expenseType: 'OFFICE_SUPPLIES',
        category: 'STATIONERY',
        department: 'HR'
      }
    );

    const delegation = await service.delegateApproval(
      'org-123',
      delegationTestApproval.instance.id,
      delegationTestApproval.instance.currentStepId,
      'manager-002',
      'Bob Manager',
      'manager-003',
      'Carol Manager',
      'Delegating while on vacation',
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
    );

    console.log('✅ Approval delegated:', {
      delegationId: delegation.id,
      fromUser: delegation.fromUserName,
      toUser: delegation.toUserName,
      reason: delegation.reason,
      expiresAt: delegation.expiresAt?.toISOString().split('T')[0],
      isActive: delegation.isActive
    });

    // Test 6: Bulk approval processing
    console.log('\n6. Testing bulk approval processing...');

    // Create multiple small expenses for bulk processing
    const bulkExpenses = [];
    for (let i = 1; i <= 5; i++) {
      const bulkExpense = await service.startApprovalProcess(
        'org-123',
        'EXPENSE',
        `bulk-expense-${i}`,
        'emp-bulk',
        'Bulk User',
        {
          amount: 25 + (i * 10),
          currency: 'USD',
          expenseType: 'OFFICE_SUPPLIES',
          category: 'STATIONERY',
          department: 'ADMIN'
        }
      );
      bulkExpenses.push(bulkExpense.instance);
    }

    const bulkApprovalResult = await service.processBulkApproval('org-123', {
      instanceIds: bulkExpenses.map(e => e.id),
      action: 'APPROVE',
      approverId: 'manager-bulk',
      approverName: 'Bulk Manager',
      comments: 'Bulk approval for small office supply expenses',
      applyToAll: false
    });

    console.log('✅ Bulk approval processed:', {
      totalRequested: bulkApprovalResult.totalRequested,
      successful: bulkApprovalResult.successful.length,
      failed: bulkApprovalResult.failed.length,
      summary: bulkApprovalResult.summary
    });

    // Test 7: Withdrawal
    console.log('\n7. Testing approval withdrawal...');

    // Start an expense and then withdraw it
    const withdrawalTestApproval = await service.startApprovalProcess(
      'org-123',
      'EXPENSE',
      'expense-withdraw',
      'emp-withdraw',
      'Withdraw User',
      {
        amount: 150,
        currency: 'USD',
        expenseType: 'MEALS',
        category: 'RESTAURANT'
      }
    );

    const withdrawal = await service.withdrawApproval(
      'org-123',
      withdrawalTestApproval.instance.id,
      'emp-withdraw',
      'Realized I submitted the wrong receipt - need to resubmit with correct documentation'
    );

    console.log('✅ Approval withdrawn:', {
      instanceId: withdrawal.instance.id,
      finalStatus: withdrawal.finalStatus,
      notifications: withdrawal.notifications.length,
      completedAt: withdrawal.instance.completedAt?.toISOString()
    });

    // Test 8: Get approval instances with filters
    console.log('\n8. Testing approval instance retrieval...');

    const allInstances = await service.getApprovalInstances('org-123');
    console.log('✅ All instances:', allInstances.length);

    const pendingInstances = await service.getApprovalInstances('org-123', { 
      status: 'PENDING' 
    });
    console.log('✅ Pending instances:', pendingInstances.length);

    const expenseInstances = await service.getApprovalInstances('org-123', { 
      entityType: 'EXPENSE' 
    });
    console.log('✅ Expense instances:', expenseInstances.length);

    const highPriorityInstances = await service.getApprovalInstances('org-123', { 
      priority: 'HIGH' 
    });
    console.log('✅ High priority instances:', highPriorityInstances.length);

    const highValueInstances = await service.getApprovalInstances('org-123', { 
      amountRange: { min: 1000 } 
    });
    console.log('✅ High value instances (>$1000):', highValueInstances.length);

    // Test 9: Test specific instance retrieval
    console.log('\n9. Testing specific instance retrieval...');

    const specificInstance = await service.getApprovalInstance('org-123', expenseApproval.instance.id);
    if (specificInstance) {
      console.log('✅ Retrieved specific instance:', {
        id: specificInstance.id,
        entityType: specificInstance.entityType,
        entityId: specificInstance.entityId,
        status: specificInstance.status,
        currentStep: specificInstance.currentStepNumber,
        stepHistory: specificInstance.stepHistory.length,
        notifications: specificInstance.notifications.length,
        submittedAt: specificInstance.submittedAt.toISOString().split('T')[0],
        dueDate: specificInstance.dueDate.toISOString().split('T')[0]
      });
    }

    // Test 10: Complex approval scenario
    console.log('\n10. Testing complex approval scenario...');

    // High-value equipment requiring multiple approvals
    const complexApproval = await service.startApprovalProcess(
      'org-123',
      'EXPENSE',
      'complex-expense-001',
      'emp-complex',
      'Complex User',
      {
        amount: 15000,
        currency: 'USD',
        expenseType: 'EQUIPMENT',
        category: 'SERVER_HARDWARE',
        department: 'IT',
        employeeRole: 'SENIOR_MANAGER',
        vendor: 'HPE',
        customCriteria: {
          hasReceipt: true,
          businessJustification: 'Critical infrastructure upgrade for data center expansion',
          budgetApproval: true,
          isRecurring: false,
          projectId: 'DATACENTER_2024',
          requiresSecurityReview: true
        }
      }
    );

    console.log('✅ Complex approval started:', {
      instanceId: complexApproval.instance.id,
      priority: complexApproval.instance.priority,
      currentStep: complexApproval.nextStep?.stepName,
      assignedTo: complexApproval.nextStep?.assignedTo.length,
      dueDate: complexApproval.instance.dueDate.toISOString().split('T')[0]
    });

    // Process through multiple approval steps
    let currentInstance = complexApproval.instance;
    let stepCount = 0;

    // Simulate approval through multiple steps
    while (currentInstance.status === 'PENDING' || currentInstance.status === 'IN_PROGRESS') {
      stepCount++;
      if (stepCount > 3) break; // Prevent infinite loop

      const stepResult = await service.processApprovalAction('org-123', {
        instanceId: currentInstance.id,
        stepId: currentInstance.currentStepId,
        approverId: `approver-${stepCount}`,
        approverName: `Approver ${stepCount}`,
        action: 'APPROVE',
        comments: `Step ${stepCount} approval - proceeding to next level`
      });

      currentInstance = stepResult.instance;
      
      console.log(`  ✅ Step ${stepCount} completed:`, {
        status: currentInstance.status,
        nextStep: stepResult.nextStep?.stepName,
        finalStatus: stepResult.finalStatus
      });

      if (stepResult.finalStatus) {
        break;
      }
    }

    console.log('\n🎉 All approval processing tests completed successfully!');

    // Summary statistics
    console.log('\n📊 Test Summary:');
    const finalAllInstances = await service.getApprovalInstances('org-123');
    const statusCounts = finalAllInstances.reduce((acc, instance) => {
      acc[instance.status] = (acc[instance.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const entityTypeCounts = finalAllInstances.reduce((acc, instance) => {
      acc[instance.entityType] = (acc[instance.entityType] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const priorityCounts = finalAllInstances.reduce((acc, instance) => {
      acc[instance.priority] = (acc[instance.priority] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    console.log(`- Total approval instances created: ${finalAllInstances.length}`);
    console.log(`- Status distribution:`, statusCounts);
    console.log(`- Entity type distribution:`, entityTypeCounts);
    console.log(`- Priority distribution:`, priorityCounts);
    console.log(`- Bulk approvals processed: ${bulkApprovalResult.summary.totalProcessed}`);
    console.log(`- Delegations created: 1`);
    console.log(`- Withdrawals processed: 1`);
    console.log(`- Average approval amount: $${(finalAllInstances.reduce((sum, i) => sum + (i.totalAmount || 0), 0) / finalAllInstances.length).toFixed(2)}`);

    // Test workflow coverage
    const workflowIds = [...new Set(finalAllInstances.map(i => i.workflowId))];
    console.log(`- Unique workflows used: ${workflowIds.length}`);

    // Test step completion analysis
    const totalSteps = finalAllInstances.reduce((sum, i) => sum + i.stepHistory.length, 0);
    const completedSteps = finalAllInstances.reduce((sum, i) => 
      sum + i.stepHistory.filter(h => h.completedAt).length, 0
    );
    console.log(`- Total approval steps: ${totalSteps}`);
    console.log(`- Completed steps: ${completedSteps}`);
    console.log(`- Step completion rate: ${((completedSteps / totalSteps) * 100).toFixed(1)}%`);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack trace:', error.stack);
  }
}

// Run the test
if (require.main === module) {
  testApprovalProcessing().catch(console.error);
}

export { testApprovalProcessing };