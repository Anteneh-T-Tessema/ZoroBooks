/**
 * @swagger
 * components:
 *   schemas:
 *     AITransactionSuggestion:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           description: Unique suggestion identifier
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         bankTransaction:
 *           $ref: '#/components/schemas/BankTransaction'
 *         suggestedDescription:
 *           type: string
 *           description: AI-suggested transaction description
 *           example: Office supplies expense
 *         suggestedEntries:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               accountId:
 *                 type: string
 *                 format: uuid
 *                 description: Account ID for the journal entry line
 *                 example: 123e4567-e89b-12d3-a456-426614174000
 *               debit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Debit amount (0 if credit entry)
 *                 example: 25.50
 *               credit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Credit amount (0 if debit entry)
 *                 example: 0.00
 *               description:
 *                 type: string
 *                 description: Line description
 *                 example: Office supplies from Staples
 *         confidenceScore:
 *           type: number
 *           format: decimal
 *           minimum: 0
 *           maximum: 1
 *           description: AI confidence in the suggestion
 *           example: 0.92
 *         status:
 *           type: string
 *           enum: [PENDING, APPROVED, REJECTED]
 *           description: Suggestion status
 *           example: PENDING
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: When the suggestion was created
 *         updatedAt:
 *           type: string
 *           format: date-time
 *           description: When the suggestion was last updated
 *     
 *     ApproveSuggestionRequest:
 *       type: object
 *       properties:
 *         postImmediately:
 *           type: boolean
 *           description: Whether to post the journal entry immediately
 *           example: true
 *         modifications:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               accountId:
 *                 type: string
 *                 format: uuid
 *                 description: Account ID to modify
 *               debit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Modified debit amount
 *               credit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Modified credit amount
 *               description:
 *                 type: string
 *                 description: Modified line description
 *           description: Optional modifications to the suggested entries
 *     
 *     RejectSuggestionRequest:
 *       type: object
 *       required:
 *         - reason
 *       properties:
 *         reason:
 *           type: string
 *           minLength: 1
 *           maxLength: 500
 *           description: Reason for rejecting the suggestion
 *           example: Incorrect account categorization
 *         feedback:
 *           type: string
 *           maxLength: 1000
 *           description: Additional feedback for AI learning
 *           example: This should be categorized as marketing expense, not office supplies
 *     
 *     ModifySuggestionRequest:
 *       type: object
 *       required:
 *         - entries
 *       properties:
 *         description:
 *           type: string
 *           maxLength: 500
 *           description: Modified transaction description
 *           example: Marketing materials expense
 *         entries:
 *           type: array
 *           minItems: 2
 *           items:
 *             type: object
 *             required:
 *               - accountId
 *             properties:
 *               accountId:
 *                 type: string
 *                 format: uuid
 *                 description: Account ID for the journal entry line
 *               debit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Debit amount (required if credit is 0)
 *               credit:
 *                 type: number
 *                 format: decimal
 *                 minimum: 0
 *                 description: Credit amount (required if debit is 0)
 *               description:
 *                 type: string
 *                 maxLength: 200
 *                 description: Line-specific description
 *         postImmediately:
 *           type: boolean
 *           description: Whether to post the journal entry immediately
 *           example: true
 *     
 *     AISuggestionsListResponse:
 *       type: object
 *       properties:
 *         suggestions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/AITransactionSuggestion'
 *         pagination:
 *           $ref: '#/components/schemas/PaginationMeta'
 *     
 *     AISuggestionResponse:
 *       type: object
 *       properties:
 *         suggestion:
 *           $ref: '#/components/schemas/AITransactionSuggestion'
 *     
 *     AILearningStats:
 *       type: object
 *       properties:
 *         totalSuggestions:
 *           type: integer
 *           description: Total number of suggestions made
 *           example: 1250
 *         approvedSuggestions:
 *           type: integer
 *           description: Number of approved suggestions
 *           example: 1100
 *         rejectedSuggestions:
 *           type: integer
 *           description: Number of rejected suggestions
 *           example: 150
 *         averageConfidence:
 *           type: number
 *           format: decimal
 *           description: Average confidence score
 *           example: 0.87
 *         accuracyRate:
 *           type: number
 *           format: decimal
 *           description: Percentage of suggestions approved
 *           example: 0.88
 *         lastLearningUpdate:
 *           type: string
 *           format: date-time
 *           description: When the AI model was last updated
 *           example: "2024-01-15T10:30:00Z"
 *     
 *     CategorizeTransactionRequest:
 *       type: object
 *       required:
 *         - transactionId
 *       properties:
 *         transactionId:
 *           type: string
 *           format: uuid
 *           description: Bank transaction ID to categorize
 *           example: 123e4567-e89b-12d3-a456-426614174000
 *         forceRecategorize:
 *           type: boolean
 *           description: Force re-categorization even if already categorized
 *           example: false
 */