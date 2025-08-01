import React, { useState, useEffect } from 'react';
import { Card, CardContent } from './ui/Card';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { 
  Check, 
  X, 
  Clock, 
  DollarSign, 
  User, 
  Calendar,
  ChevronRight,
  AlertCircle
} from 'lucide-react';

interface MobileApprovalItem {
  id: string;
  expenseId: string;
  submitterName: string;
  submitterAvatar?: string;
  amount: number;
  currency: string;
  description: string;
  category: string;
  submittedAt: Date;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  isOverdue: boolean;
  daysWaiting: number;
  receiptUrl?: string;
}

interface MobileApprovalInterfaceProps {
  userId: string;
}

export const MobileApprovalInterface: React.FC<MobileApprovalInterfaceProps> = ({ userId }) => {
  const [approvals, setApprovals] = useState<MobileApprovalItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    loadMobileApprovals();
  }, [userId]);

  const loadMobileApprovals = async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/approval-dashboard/queue/mobile');
      const data = await response.json();
      setApprovals(data.items);
    } catch (error) {
      console.error('Failed to load mobile approvals:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApproval = async (action: 'approve' | 'reject') => {
    if (currentIndex >= approvals.length) return;

    const currentApproval = approvals[currentIndex];
    setProcessing(true);

    try {
      const response = await fetch(`/api/approval-processing/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          approvalId: currentApproval.id,
          comments: '' // Could add comment input later
        })
      });

      if (response.ok) {
        // Move to next approval
        if (currentIndex < approvals.length - 1) {
          setCurrentIndex(currentIndex + 1);
        } else {
          // Reload approvals if we've reached the end
          await loadMobileApprovals();
          setCurrentIndex(0);
        }
      }
    } catch (error) {
      console.error(`Failed to ${action} approval:`, error);
    } finally {
      setProcessing(false);
    }
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(date));
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-red-500';
      case 'high': return 'bg-orange-500';
      case 'medium': return 'bg-yellow-500';
      default: return 'bg-gray-500';
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="text-center">
          <Clock className="h-8 w-8 animate-spin mx-auto mb-2" />
          <p>Loading approvals...</p>
        </div>
      </div>
    );
  }

  if (approvals.length === 0) {
    return (
      <div className="text-center py-12">
        <Check className="h-16 w-16 text-green-500 mx-auto mb-4" />
        <h3 className="text-lg font-semibold mb-2">All caught up!</h3>
        <p className="text-gray-600">No pending approvals at the moment.</p>
      </div>
    );
  }

  const currentApproval = approvals[currentIndex];

  return (
    <div className="max-w-md mx-auto bg-white min-h-screen">
      {/* Header */}
      <div className="bg-blue-600 text-white p-4">
        <div className="flex justify-between items-center">
          <h1 className="text-lg font-semibold">Approvals</h1>
          <Badge variant="secondary" className="bg-white/20 text-white">
            {currentIndex + 1} of {approvals.length}
          </Badge>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="bg-gray-200 h-1">
        <div 
          className="bg-blue-600 h-1 transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / approvals.length) * 100}%` }}
        />
      </div>

      {/* Current Approval Card */}
      <div className="p-4">
        <Card className="mb-4">
          <CardContent className="p-0">
            {/* Priority Indicator */}
            <div className={`h-1 ${getPriorityColor(currentApproval.priority)}`} />
            
            <div className="p-4">
              {/* Header */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-gray-600" />
                  </div>
                  <div>
                    <p className="font-semibold">{currentApproval.submitterName}</p>
                    <p className="text-sm text-gray-600">{currentApproval.category}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold">
                    {currentApproval.currency} {currentApproval.amount.toLocaleString()}
                  </p>
                  {currentApproval.isOverdue && (
                    <Badge variant="destructive" className="text-xs">
                      <AlertCircle className="h-3 w-3 mr-1" />
                      Overdue
                    </Badge>
                  )}
                </div>
              </div>

              {/* Description */}
              <div className="mb-4">
                <p className="text-gray-800 mb-2">{currentApproval.description}</p>
                <div className="flex items-center text-sm text-gray-600 space-x-4">
                  <div className="flex items-center">
                    <Calendar className="h-4 w-4 mr-1" />
                    {formatDate(currentApproval.submittedAt)}
                  </div>
                  <div className="flex items-center">
                    <Clock className="h-4 w-4 mr-1" />
                    {currentApproval.daysWaiting} days
                  </div>
                </div>
              </div>

              {/* Receipt Preview */}
              {currentApproval.receiptUrl && (
                <div className="mb-4">
                  <img 
                    src={currentApproval.receiptUrl} 
                    alt="Receipt"
                    className="w-full h-32 object-cover rounded border"
                  />
                </div>
              )}

              {/* Quick Details */}
              <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
                <div className="bg-gray-50 p-3 rounded">
                  <p className="text-gray-600">Priority</p>
                  <p className="font-semibold capitalize">{currentApproval.priority}</p>
                </div>
                <div className="bg-gray-50 p-3 rounded">
                  <p className="text-gray-600">Expense ID</p>
                  <p className="font-semibold">#{currentApproval.expenseId}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <Button
            variant="destructive"
            size="lg"
            onClick={() => handleApproval('reject')}
            disabled={processing}
            className="h-14"
          >
            <X className="h-5 w-5 mr-2" />
            Reject
          </Button>
          <Button
            size="lg"
            onClick={() => handleApproval('approve')}
            disabled={processing}
            className="h-14 bg-green-600 hover:bg-green-700"
          >
            <Check className="h-5 w-5 mr-2" />
            Approve
          </Button>
        </div>

        {/* Navigation */}
        <div className="flex justify-between items-center">
          <Button
            variant="outline"
            onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
            disabled={currentIndex === 0}
          >
            Previous
          </Button>
          
          <Button
            variant="outline"
            onClick={() => setCurrentIndex(Math.min(approvals.length - 1, currentIndex + 1))}
            disabled={currentIndex === approvals.length - 1}
          >
            Next
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>

        {/* Quick Stats */}
        <div className="mt-6 grid grid-cols-3 gap-3 text-center">
          <div className="bg-green-50 p-3 rounded">
            <p className="text-2xl font-bold text-green-600">
              {approvals.filter(a => a.priority === 'low').length}
            </p>
            <p className="text-xs text-gray-600">Low Priority</p>
          </div>
          <div className="bg-yellow-50 p-3 rounded">
            <p className="text-2xl font-bold text-yellow-600">
              {approvals.filter(a => a.priority === 'medium' || a.priority === 'high').length}
            </p>
            <p className="text-xs text-gray-600">Med/High</p>
          </div>
          <div className="bg-red-50 p-3 rounded">
            <p className="text-2xl font-bold text-red-600">
              {approvals.filter(a => a.isOverdue).length}
            </p>
            <p className="text-xs text-gray-600">Overdue</p>
          </div>
        </div>
      </div>
    </div>
  );
};